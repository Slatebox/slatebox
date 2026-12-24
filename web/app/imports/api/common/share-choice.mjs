// What is picked in the Share window and not applied yet: a level for the slate's link, a typed password, an end date.
// Nobody may leave the window believing it counts when it doesn't. Done applies it; every other way out stays and says so.
// Plain data and reading, shared by the window and its test (scripts/share-choice.test.mjs).

const CAN = Object.freeze({ READ: 'view', COMMENT: 'comment on', EDIT: 'edit' })

export const CHOICE_WORDS = Object.freeze({
  open: "Your change isn't applied yet.",
  noLink: "This link isn't made yet.",
  apply: 'Apply access',
  create: 'Create link',
  publish: 'Make public',
  discard: 'Discard',
  applying: 'Applying…',
  offline: "You're offline, so this can't be applied now.",
  viewComments: 'People who can view can also read the comments.',
})

/** Under Unlisted and Public: what the slate's link gives now, as it is stored; null where there is none. */
export function storedLinkWords({ visibility, permission }) {
  const right = CAN[permission]
  if (!right) return null
  if (visibility === 'unlisted') return `Anyone with this link can ${right} this slate.`
  return visibility === 'public' ? `Anyone can ${right} this slate.` : null
}

/**
 * The picked level that isn't stored, or null. choice: { type, permission }; visibility and permission as stored.
 * make: the slate has no such link yet, so applying it would open the slate to more people.
 */
export function openChoice({ choice, visibility, permission }) {
  if (!choice?.type || !choice.permission) return null
  const make = choice.type !== visibility
  return make || choice.permission !== permission ? { type: choice.type, permission: choice.permission, make } : null
}

/**
 * Enter held down on a button that closes the window: the focus goes back to what opened it, and the repeats of the same
 * press would open it again. They count for nothing until the next press (or the key is let go).
 */
export function ignoreHeldEnter(win) {
  const stop = () => { win.removeEventListener('keydown', down, true); win.removeEventListener('keyup', stop, true) }
  function down(event) {
    if (event.key !== 'Enter' || !event.repeat) { stop(); return }
    event.preventDefault()
    event.stopPropagation()
  }
  win.addEventListener('keydown', down, true)
  win.addEventListener('keyup', stop, true)
  return stop
}

/** The button that applies a level: it says what it does. */
export function applyWords({ type, make }) {
  if (!make) return CHOICE_WORDS.apply
  return type === 'public' ? CHOICE_WORDS.publish : CHOICE_WORDS.create
}

/**
 * Someone leaves the window, or the part of it they picked in. how: 'done', or 'away' (Esc, a click outside, another
 * part). choice: openChoice's answer; safety: a password or an end date is typed and not set.
 * → 'close'; 'apply' (then close); 'hold' (stay and say so); 'wait' (a change is on its way).
 * Done never makes a link or a slate public that wasn't: that takes its own button.
 */
export function leaveStep({ how, choice = null, safety = false, saving = false }) {
  if (saving) return 'wait'
  if (!choice && !safety) return 'close'
  return how === 'done' && !choice?.make ? 'apply' : 'hold'
}
